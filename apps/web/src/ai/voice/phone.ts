/**
 * The phone's own speech recognition and voices, through Whispmind's app for Android (apps/desktop/android/Speech.kt):
 * its web view has neither, and gives the microphone only to pages opened over HTTPS. The app answers the main page of a
 * server in its list and nobody else; in a browser, in an older app and in the apps for computers there is nothing to ask.
 */
import { currentLocale } from "@whispmind/shared";
import { speechPort, type AppPort } from "../../lib/whispmindApp";
import { EarError, type EarTrouble, type Recognition, type Recognizer } from "./ear";

/** What the phone can do in one language. */
export interface PhoneSpeech {
  /** What turns speech into text: the phone itself ("device"), or the service Android hands it to; null: nothing. */
  listen: "device" | "service" | null;
  /** Whether it has a voice that needs no network. */
  read: boolean;
}

/** An answer of the app; `id` is that of the question. */
interface Answer {
  id: number;
  is: "can" | "level" | "heard" | "end" | "read" | "error";
  listen?: PhoneSpeech["listen"];
  read?: boolean;
  level?: number;
  text?: string;
  why?: string;
}

let port: AppPort | undefined;
let last = 0;
const asked = new Map<number, (answer: Answer) => void>();

/** Told anew each time: an older web view may let the app add it only after the page's own scripts. */
function connect(): AppPort | undefined {
  const found = speechPort();
  if (found && found !== port) {
    port = found;
    found.addEventListener("message", (e) => {
      if (port !== found || typeof e.data !== "string") return;
      const answer = JSON.parse(e.data) as Answer;
      asked.get(answer.id)?.(answer);
    });
  }
  return found;
}

const send = (message: Record<string, unknown>) => connect()?.postMessage(JSON.stringify(message));

function ask(message: Record<string, unknown>, on: (answer: Answer) => void): number {
  const id = ++last;
  asked.set(id, on);
  send({ id, ...message });
  return id;
}

// ---------------------------------------------------------------------------------------------------------------------
// What the phone can do

const known = new Map<string, PhoneSpeech>();
const watching = new Set<() => void>();
/** The latest question about it: the app may answer it twice, as its voices take a moment to be known. */
let looking: { id: number; lang: string } | null = null;

function look(how: "can" | "open", on?: (answer: Answer) => void) {
  const lang = currentLocale();
  if (looking) asked.delete(looking.id);
  const id = ask({ do: how, lang }, (answer) => {
    if (answer.is === "can") {
      known.set(lang, { listen: answer.listen ?? null, read: answer.read === true });
      for (const told of [...watching]) told();
    }
    on?.(answer);
  });
  looking = { id, lang };
}

/** What the phone can do in the language of the app; null where there is nothing to ask, and until it has answered. */
export function phoneSpeech(): PhoneSpeech | null {
  const lang = currentLocale();
  if (!connect()) return null;
  if (!known.has(lang) && looking?.lang !== lang) look("can");
  return known.get(lang) ?? null;
}

/** Tells when it is known, or has changed. */
export function onPhoneSpeech(listener: () => void): () => void {
  watching.add(listener);
  return () => void watching.delete(listener);
}

// ---------------------------------------------------------------------------------------------------------------------
// Listening

const TROUBLE: Record<string, EarTrouble> = { refused: "phoneDenied", network: "phoneOffline", absent: "phone", changed: "phoneChanged" };
const trouble = (why = ""): EarTrouble => TROUBLE[why] ?? "busy";

/** One listening of the phone, as the browsers' recognition is one. */
class PhoneRecognition implements Recognition {
  lang = "";
  continuous = false;
  interimResults = true;
  onresult: Recognition["onresult"] = null;
  onerror: Recognition["onerror"] = null;
  onend: Recognition["onend"] = null;
  onlevel: Recognition["onlevel"] = null;
  private id = 0;

  /** `agreed`: as phoneRecognizer has it. */
  constructor(private agreed: PhoneSpeech["listen"] | undefined) {}

  private result(text: string, isFinal: boolean) {
    if (text) this.onresult?.({ results: [Object.assign([{ transcript: text }], { isFinal })] });
  }

  start() {
    const by = this.agreed === "device" ? "device" : known.get(this.lang)?.listen;
    this.id = ask({ do: "listen", lang: this.lang, by }, (answer) => {
      if (answer.is === "level") return this.onlevel?.(answer.level ?? 0);
      if (answer.is === "heard") return this.result(answer.text ?? "", false);
      asked.delete(answer.id);
      if (answer.is === "end") this.result(answer.text ?? "", true);
      else if (answer.why !== "nothing") {
        // A language was taken off the phone, for example: the next press goes by what is there now, and it is told what that is.
        if (answer.why === "absent") return look("can", (now) => this.onerror?.({ error: by === "device" && now.listen === "service" ? "changed" : "absent" }));
        return this.onerror?.({ error: answer.why ?? "" });
      }
      this.onend?.();
    });
  }

  stop() {
    send({ id: this.id, do: "stop" });
  }

  abort() {
    if (asked.delete(this.id)) send({ id: this.id, do: "drop" });
  }
}

/**
 * The phone as what hears; `agreed`: what the person knows to hear them, so that no other takes its place unsaid. When the phone
 * can't do it by itself any more, `tell` tells them of the service, and says whether they go on with it.
 */
export function phoneRecognizer(agreed = phoneSpeech()?.listen, tell: () => Promise<boolean> = async () => false): Recognizer {
  return {
    make: () => new PhoneRecognition(agreed),
    open: () =>
      new Promise((resolve, reject) => {
        let telling = false;
        look("open", ({ is, why, listen }) => {
          // It answers once more when its voices are known.
          if (telling) return;
          if (is === "error") return reject(new EarError(trouble(why)));
          if (!listen) return reject(new EarError("phone"));
          if (listen === "device" || agreed !== "device") return resolve();
          telling = true;
          tell().then((yes) => {
            if (!yes) return reject(new EarError("phoneChanged"));
            agreed = listen;
            resolve();
          }, reject);
        });
      }),
    continuous: () => false,
    trouble,
    // It always says when it is over, but a service far away may take a while.
    lastMs: 5000,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Reading aloud

/** The texts being read, or about to be. */
const reading = new Map<number, () => void>();

/**
 * Reads a text with the phone's own voice, after those before it. Settles once it is read, or can't be, or is stopped; false: the
 * phone has no such voice any more.
 */
export const phoneRead = (text: string): Promise<boolean> =>
  new Promise((resolve) => {
    const over = ({ id, why }: Pick<Answer, "id" | "why">) => {
      asked.delete(id);
      reading.delete(id);
      // What it can do now, for the buttons.
      if (why === "absent") look("can");
      resolve(why !== "absent");
    };
    const id = ask({ do: "read", lang: currentLocale(), text }, over);
    reading.set(id, () => over({ id }));
  });

export function phoneSilence() {
  send({ do: "silence" });
  for (const over of [...reading.values()]) over();
}
