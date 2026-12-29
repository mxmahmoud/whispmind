// Stands in for the services of the scene "voice": the AI service of "ask", and here a speech service that speaks OpenAI's audio
// API. It understands nothing: each recording that comes is taken for the next sentence of the scene, whose recording the scene
// has just played to the microphone. It reads aloud what it has a recording of, and nothing else.
import { spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { ASKED, GAP, SLOW, recording, sentencesOf } from "../lib/spoken.mjs";
import { LANG } from "../lib/words.mjs";
import "./ask.mjs";

const PORT = Number(process.env.SPEECH_PORT ?? 80);
const RATE = 48_000;
/** What it was asked, for the scene to look at: how many recordings, the texts it read, and what went wrong. */
const log = { heard: 0, read: [], wrong: [] };

/** The samples of a recording: 16 bits, one channel. */
const samples = (one) => {
  const { stdout, status, error } = spawnSync("ffmpeg", ["-v", "error", "-i", "-", "-f", "s16le", "-ac", "1", "-ar", String(RATE), "-"], { input: recording(one) });
  if (status !== 0) throw error ?? new Error(`ffmpeg can't read ${one.file}`);
  return stdout;
};

/** The sound of these sentences as a WAV file whose rate is given too low: the browser plays it slower, as the scene is filmed. */
function wav(sentences) {
  const pause = Buffer.alloc(Math.round(GAP * RATE) * 2); // After the last one too: the next sound may follow at once.
  const data = Buffer.concat(sentences.flatMap((one) => [samples(one), pause]));
  const head = Buffer.alloc(44);
  const rate = RATE / SLOW;
  head.write("RIFF", 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write("WAVEfmt ", 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write("data", 36);
  head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

/** The service itself, for a test to close. */
export const speech = createServer(async (req, res) => {
  const parts = [];
  for await (const part of req) parts.push(part);
  const body = Buffer.concat(parts);
  const json = (status, value) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(value));
  try {
    if (req.url === "/log") return json(200, log);
    if (req.url.endsWith("/audio/transcriptions")) {
      if (!body.includes(`name="language"\r\n\r\n${LANG}\r\n`)) throw new Error("The recording is said to be in another language");
      if (!body.includes(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) throw new Error("There is no recording");
      const next = ASKED[log.heard++];
      if (!next) throw new Error("More was said than the scene has");
      return json(200, { text: next.text });
    }
    if (req.url.endsWith("/audio/speech")) {
      const { input } = JSON.parse(body);
      const sound = wav(sentencesOf(input));
      log.read.push(input);
      return res.writeHead(200, { "content-type": "audio/wav" }).end(sound);
    }
    return json(404, {});
  } catch (e) {
    log.wrong.push(e.message);
    console.error(e.message);
    return json(500, { error: { message: e.message } });
  }
}).listen(PORT, () => console.log(`Speech on ${speech.address().port}`));
