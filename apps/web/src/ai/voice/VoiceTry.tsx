import { useEffect, useRef, useState } from "react";
import { AudioLines, Square } from "lucide-react";
import { numberFormat, t } from "@whispmind/shared";
import { Button } from "../../components/ui";
import { onScreen, watchLeaving } from "./leaving";
import { nowReading, stopReading } from "./ListenButton";
import { makeEar, readerHost, type VoiceRequest } from "./means";
import { createMouth, readable } from "./mouth";
import { asRecording } from "./recording";
import { sleepSound, sound, wakeSound } from "./sound";
import type { VoiceSetup } from "./VoiceStatus";

/** How many tries stay on screen: enough to compare a few services, until the page is left. */
const KEPT = 5;

/** What one service did: its model and where it is, how long it took, and what it understood or why it failed. */
interface Step {
  by: string;
  seconds: number;
  text?: string;
  problem?: string;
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
const named = (model: string | null | undefined, host: string | null) => [model, host].filter(Boolean).join(", ");

/**
 * Tries the speech services as they are saved, by the ways and the limits of the voice chat: one reads a sentence aloud, and
 * the other gets that very sound. Where none reads, the administrator says something. Nothing of it is kept but on screen.
 */
export function VoiceTry({ voice, request, unsaved }: { voice: VoiceSetup; request: VoiceRequest; unsaved: boolean }) {
  const [state, setState] = useState<State>("off");
  const [tries, setTries] = useState<Tried[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  /** What a press does to the try under way, and what ends it at once. */
  const under = useRef<{ press: () => void; stop: () => void } | null>(null);
  useEffect(() => () => under.current?.stop(), []);
  const reads = voice.speak === "service";
  const hears = voice.listen === "service";
  if (!reads && !hears) return null;
  const sentence = t("ai.admin.voiceTrySentence");

  const start = async () => {
    stopReading();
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
    under.current = { press: stop, stop };
    setProblem(null);

    const id = Date.now();
    const put = (step: Partial<Tried>) => {
      if (signal.aborted) return;
      setTries((all) => (all[0]?.id === id ? [{ ...all[0], ...step }, ...all.slice(1)] : [{ id, ...step }, ...all].slice(0, KEPT)));
    };
    const reader = named(voice.models?.speak, readerHost(voice));
    const listener = named(voice.models?.listen, voice.host);

    const readAndHear = async () => {
      show("asking");
      const from = Date.now();
      const took = (since: number) => (Date.now() - since) / 1000;
      let data: ArrayBuffer;
      let recording: Blob;
      try {
        data = await readable((await request("/voice/speech", { method: "POST", body: { text: sentence }, signal })).arrayBuffer());
        const seconds = took(from);
        recording = await readable(asRecording(data));
        put({ read: { by: reader, seconds } });
      } catch (e) {
        return put({ read: { by: reader, seconds: took(from), problem: reason(e) } });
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
        try {
          const { text } = await readable((await request("/voice/text", { method: "POST", body: recording, signal })).json() as Promise<{ text: string }>);
          put({ heard: { by: listener, seconds: took(since), text } });
        } catch (e) {
          put({ heard: { by: listener, seconds: took(since), problem: reason(e) } });
        }
      }
      await played;
    };

    const sayAndHear = async () => {
      let sent = 0;
      // The service itself, and not the phone that may stand in for it.
      const ear = makeEar({ ...voice, own: false }, (path, init) => ((sent = Date.now()), request(path, init)));
      signal.addEventListener("abort", ear.close);
      show("starting");
      try {
        await ear.open();
        if (signal.aborted || !(await onScreen()) || signal.aborted) return;
        const turn = ear.listen({ over: () => show("writing") });
        under.current!.press = turn.finish;
        show("on");
        const text = await turn.text;
        // Silence is sent nowhere.
        if (!sent) return setProblem(t("ai.admin.voiceTryNothing"));
        put({ heard: { by: listener, seconds: (Date.now() - sent) / 1000, text } });
      } catch (e) {
        if (signal.aborted) return;
        if (sent) put({ heard: { by: listener, seconds: (Date.now() - sent) / 1000, problem: reason(e) } });
        else setProblem(reason(e));
      }
    };

    try {
      await (reads ? readAndHear() : sayAndHear());
    } finally {
      stop();
    }
  };

  const busy = state !== "off";
  return (
    <div ref={root} data-voice-try={state} className="rounded-md border border-neutral-200 p-3 text-sm dark:border-neutral-800">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Button type="button" className="max-md:min-h-11" disabled={unsaved && !busy} onClick={() => (under.current ? under.current.press() : void start())}>
          {busy ? <Square size={16} aria-hidden /> : <AudioLines size={16} aria-hidden />}
          {t(busy ? "ai.admin.voiceTryStop" : "ai.admin.voiceTry")}
        </Button>
        <p role="status" className="font-medium">
          {state !== "off" && SAYS[state]()}
        </p>
      </div>
      <p className="mt-2 text-xs text-neutral-500">
        {unsaved ? t("ai.admin.voiceTrySave") : !reads ? t("ai.admin.voiceTrySay") : t(hears ? "ai.admin.voiceTryBoth" : "ai.admin.voiceTryReads", { sentence })}
      </p>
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
  return (
    <div>
      <p>
        <span className="font-medium">{label}</span>
        {!step.problem && <> · {t("ai.admin.voiceTrySeconds", { seconds: numberFormat({ minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(step.seconds) })}</>}
        <span className="text-neutral-500 [overflow-wrap:anywhere] dark:text-neutral-400"> · {step.by}</span>
      </p>
      {step.problem ? (
        <p className="text-red-600 [overflow-wrap:anywhere] dark:text-red-400">{step.problem}</p>
      ) : (
        step.text !== undefined && <p className="[overflow-wrap:anywhere]">{step.text ? t("ai.admin.voiceTryText", { text: step.text }) : t("ai.admin.voiceTryNothing")}</p>
      )}
    </div>
  );
}
