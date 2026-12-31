import http from "node:http";
import type { AddressInfo } from "node:net";

/**
 * A stand-in for the speech side of OpenRouter, which answers as the real one was measured to on 2026-12-31: its free models with the
 * formats and voices each of them takes, the limit that all of them share, and lists that leave speech models out unless they are asked
 * for. What `verbose_json` gives is taken from its documentation, not measured.
 */
export const HEYGEN = "heygen/heygen-voice-1-turbo:free";
export const FISH = "fish-audio/s2.1-pro-free:free";
export const FISH_3 = "fish-audio/s3-pro:free";
export const HEARS = "fish-audio/transcribe-2-pro:free";
/** One that costs something, and so isn't held to the limit of the free ones. */
export const WHISPER = "openai/whisper-large-v3-turbo";
export const VOICES = ["nadine", "tabitha", "bram", "gareth", "noelle", "meredith", "sabrina", "lucian", "weston", "vincent"];

const ERROR = (message: string, code: number, more: object = {}) => ({ error: { message, code, ...more } });

export interface Asked {
  at: number;
  method: string;
  path: string;
  key: string | undefined;
  /** The fields of the request: of the JSON, or of the form. */
  model?: string;
  voice?: string;
  input?: string;
  format?: string;
  language?: string;
  prompt?: string;
}

/** Samples of a quiet tone, as HeyGen sends them. */
export function tone(seconds: number, rate = 44_100): Buffer {
  const samples = Buffer.alloc(Math.round(seconds * rate) * 2);
  for (let i = 0; i < samples.length / 2; i++) samples.writeInt16LE(Math.round(8000 * Math.sin((i * 2 * Math.PI * 220) / rate)), i * 2);
  return samples;
}

export async function openRouter({ port = 0, host = "127.0.0.1" } = {}) {
  const asked: Asked[] = [];
  /** What a model does in place of what it usually does. */
  const instead = new Map<string, (res: http.ServerResponse, sent: Asked) => void>();
  const state = {
    asked,
    instead,
    /** The text that is heard, and the language that the longer answer names with it. */
    heard: "Guten Morgen! Was steht heute an?" as string,
    language: "de" as string | undefined,
    limit: { perMinute: 20, over: null as "min" | "day" | null, reset: 0 },
    /** What a model that makes mp3 sends: something a test can tell by its name, no sound. */
    mp3: (model: string) => Buffer.from(`ID3 ${model}`),
    base: "",
    close: async () => {},
  };
  let recent: number[] = [];

  const json = (res: http.ServerResponse, body: unknown, status = 200) => void res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
  const limited = (res: http.ServerResponse, model: string): boolean => {
    if (!model.endsWith(":free")) return false;
    recent = recent.filter((t) => Date.now() - t < 60_000);
    const over = state.limit.over ?? (recent.length >= state.limit.perMinute ? "min" : null);
    if (!over) {
      recent.push(Date.now());
      return false;
    }
    const reset = state.limit.reset || (recent[0] ?? Date.now()) + 60_000;
    json(res, ERROR(`Rate limit exceeded: free-models-per-${over}. `, 429, { metadata: { headers: { "X-RateLimit-Limit": String(state.limit.perMinute), "X-RateLimit-Remaining": "0", "X-RateLimit-Reset": String(reset) } } }), 429);
    return true;
  };

  const speak = (res: http.ServerResponse, { model = "", voice, input = "", format }: Asked) => {
    const sound = (type: string, data: Buffer) => void res.writeHead(200, { "content-type": type, "x-generation-id": "gen-tts-1" }).end(data);
    const seconds = Math.max(0.2, Math.min(3, input.length / 40));
    if (model === HEYGEN) {
      if (format && format !== "pcm") return json(res, ERROR(`response_format "${format}" is not supported by this provider. Supported: pcm.`, 400), 400);
      if (voice && !VOICES.includes(voice)) return json(res, ERROR("HTTP 400: Voice not found", 400), 400);
      return sound("audio/pcm;rate=44100;channels=1", tone(seconds));
    }
    // Any voice is taken, and one that isn't known is no error.
    if (model === FISH || model === FISH_3) return format === "mp3" ? sound("audio/mpeg", state.mp3(model)) : sound("audio/pcm;rate=44100;channels=1", tone(seconds));
    json(res, ERROR(`${model} is not a valid model ID`, 400), 400);
  };
  const hear = (res: http.ServerResponse, { model = "", format, language }: Asked) => {
    if (model !== HEARS && model !== WHISPER) return json(res, ERROR(`${model} is not a valid model ID`, 400), 400);
    const mark = model === HEARS ? "<|speaker:0|> " : "";
    json(res, { text: state.heard && mark + state.heard, ...(format === "verbose_json" ? { language: language ?? state.language, duration: 7 } : {}), usage: { seconds: 7, cost: 0 } });
  };

  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", async () => {
      const body = Buffer.concat(chunks);
      const { pathname, searchParams } = new URL(req.url ?? "", "http://openrouter.ai");
      const path = pathname.replace("/api/v1", "");
      const sent: Asked = { at: Date.now(), method: req.method ?? "", path: path + (searchParams.size ? `?${searchParams}` : ""), key: req.headers.authorization };
      asked.push(sent);
      const type = req.headers["content-type"] ?? "";
      if (type.startsWith("multipart/form-data")) {
        const form = await new Response(new Uint8Array(body), { headers: { "content-type": type } }).formData();
        const field = (name: string) => (form.has(name) ? String(form.get(name)) : undefined);
        Object.assign(sent, { model: field("model"), format: field("response_format"), language: field("language"), prompt: field("prompt") });
      } else if (type.startsWith("application/json")) {
        const { model, voice, input, response_format: format } = JSON.parse(body.toString()) as Record<string, string>;
        Object.assign(sent, { model, voice, input, format });
      }
      if (path === "/models") return json(res, { data: LISTS[(searchParams.get("output_modalities") ?? "text") as keyof typeof LISTS] ?? [] });
      const other = instead.get(sent.model ?? "");
      if (typeof other === "function") return other(res, sent);
      if (limited(res, sent.model ?? "")) return;
      if (path === "/audio/speech") return speak(res, sent);
      if (path === "/audio/transcriptions") return hear(res, sent);
      json(res, ERROR("Not Found", 404), 404);
    });
  });
  await new Promise<void>((resolve) => server.listen(port, host, resolve));
  state.base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;
  state.close = async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  };
  return state;
}

/** A few entries of each list, with the fields that matter here. */
const LISTS = {
  text: [{ id: "openai/gpt-5-mini", supported_voices: null, endpoints: ["/api/v1/chat/completions"] }],
  transcription: [
    { id: WHISPER, supported_voices: null, pricing: { prompt: "0.00000333", completion: "0" }, endpoints: ["/api/v1/audio/transcriptions"] },
    { id: "mistralai/voxtral-mini-transcribe-3-1:batch", supported_voices: null, pricing: { prompt: "0.0000291667", completion: "0" }, endpoints: ["/api/v1/batches"] },
    { id: "cohere/transcribe-2", supported_voices: null, pricing: { prompt: "0.000025", completion: "0" }, endpoints: ["/api/v1/audio/transcriptions"] },
    { id: HEARS, supported_voices: null, pricing: { prompt: "0", completion: "0" }, endpoints: ["/api/v1/audio/transcriptions"] },
  ],
  speech: [
    { id: "hexgrad/kokoro-82m", supported_voices: ["af_alloy", "af_bella"], pricing: { prompt: "0.00000099", completion: "0" }, endpoints: ["/api/v1/audio/speech"] },
    { id: FISH_3, supported_voices: null, pricing: { prompt: "0", completion: "0" }, endpoints: ["/api/v1/audio/speech"] },
    { id: HEYGEN, supported_voices: VOICES, pricing: { prompt: "0", completion: "0" }, endpoints: ["/api/v1/audio/speech"] },
    { id: FISH, supported_voices: null, pricing: { prompt: "0", completion: "0" }, endpoints: ["/api/v1/audio/speech"] },
  ],
};
