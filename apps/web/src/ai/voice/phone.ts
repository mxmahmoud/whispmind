/**
 * The phone's own speech recognition and voices, through Whispmind's app for Android (apps/desktop/android/Speech.kt):
 * its web view has neither, and gives the microphone only to pages opened over HTTPS. The app answers the main page of a
 * server in its list and nobody else; in a browser, in an older app and in the apps for computers there is nothing to ask.
 */
import { speechPort, type AppPort } from "../../lib/whispmindApp";
import { EarError, type EarTrouble, type Recognition, type Recognizer } from "./ear";
import { voiceLanguage } from "./language";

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
/** The latest question about each language: the app may answer it twice, as its voices take a moment to be known. */
const looking = new Map<string, number>();

function look(how: "can" | "open", lang: string, on?: (answer: Answer) => void) {
  asked.delete(looking.get(lang) ?? 0);
  const id = ask({ do: how, lang }, (answer) => {
    if (answer.is === "can") {
      known.set(lang, { listen: answer.listen ?? null, read: answer.read === true });
      for (const told of [...watching]) told();
    }
    on?.(answer);
  });
  looking.set(lang, id);
}

/**
 * What the phone can do in a language, the one listened in unless another is named; null where there is nothing to ask, and
 * until it has answered. It is asked once for each language: what is listened in and what is read may be two.
 */
export function phoneSpeech(lang: string = voiceLanguage()): PhoneSpeech | null {
  if (!connect()) return null;
  if (!known.has(lang) && !looking.has(lang)) look("can", lang);
  return known.get(lang) ?? null;
}

/** Tells when it is known, or has changed. */
export function onPhoneSpeech(listener: () => void): () => void {
  watching.add(listener);
  return () => void watching.delete(listener);
}

/** Whether the app has answered at all: it is there for this page, whatever it can do in one language or another. */
export const phoneAnswers = () => !!connect() && known.size > 0;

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

  /** `agreed`, `words`: as phoneRecognizer has them. */
  constructor(
    private agreed: PhoneSpeech["listen"] | undefined,
    private words: readonly string[],
  ) {}

  private result(text: string, isFinal: boolean) {
    if (text) this.onresult?.({ results: [Object.assign([{ transcript: text }], { isFinal })] });
  }

  start() {
    const by = this.agreed === "device" ? "device" : known.get(this.lang)?.listen;
    this.id = ask({ do: "listen", lang: this.lang, by, ...(this.words.length ? { words: this.words } : {}) }, (answer) => {
      if (answer.is === "level") return this.onlevel?.(answer.level ?? 0);
      if (answer.is === "heard") return this.result(answer.text ?? "", false);
      asked.delete(answer.id);
      if (answer.is === "end") this.result(answer.text ?? "", true);
      else if (answer.why !== "nothing") {
        // A language was taken off the phone, for example: the next press goes by what is there now, and it is told what that is.
        if (answer.why === "absent") return look("can", this.lang, (now) => this.onerror?.({ error: by === "device" && now.listen === "service" ? "changed" : "absent" }));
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
 * The phone as what hears, in the language `lang`; `agreed`: what the person knows to hear them, so that no other takes its
 * place unsaid. When the phone can't do it by itself, `tell` tells them of the service, and says whether they go on with it. `words`: names
 * and words for it to go by; an older app, and Android before version 13, takes no notice of them.
 */
export function phoneRecognizer(
  lang: string = voiceLanguage(),
  agreed = phoneSpeech(lang)?.listen,
  tell: () => Promise<boolean> = async () => false,
  words: readonly string[] = [],
): Recognizer {
  return {
    make: () => new PhoneRecognition(agreed, words),
    open: () =>
      new Promise((resolve, reject) => {
        let telling = false;
        look("open", lang, ({ is, why, listen }) => {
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
 * phone has no such voice any more. `speed`: 1 is as fast as it is set in Android; an older app takes no notice of any other.
 */
export const phoneRead = (text: string, lang: string = voiceLanguage(), speed = 1): Promise<boolean> =>
  new Promise((resolve) => {
    const over = ({ id, why }: Pick<Answer, "id" | "why">) => {
      asked.delete(id);
      reading.delete(id);
      // What it can do now, for the buttons.
      if (why === "absent") look("can", lang);
      resolve(why !== "absent");
    };
    const id = ask({ do: "read", lang, text, ...(speed === 1 ? {} : { rate: speed }) }, over);
    reading.set(id, () => over({ id }));
  });

export function phoneSilence() {
  send({ do: "silence" });
  for (const over of [...reading.values()]) over();
}
