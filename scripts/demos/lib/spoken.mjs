// What is said aloud in the scene "voice": the sentences, and their recordings in voices/ (see there where they come from).
// The assistant's last three are the app's own words, in packages/shared/src/i18n (apps/server/test/demo-voice.test.ts compares).
import { readFileSync } from "node:fs";
import { LANG, t } from "./words.mjs";

/** So many times slower than the clip the scene is filmed: two windows take that long. Its sounds are played that much slower. */
export const SLOW = 6;
/** Between two sentences of the assistant, in seconds of the clip. */
export const GAP = 0.25;

const sentence = (who, name, text) => ({ who, text, file: `voices/${LANG}/${who}-${name}.ogg` });
/** What Mia says, in this order. */
export const ASKED = [
  sentence("asks", "band", t("Where is the band setting up on Saturday?")),
  sentence("asks", "add", t("Add batteries to the shopping list.")),
  sentence("asks", "undo", t("Undo.")),
];
const ANSWERS = [
  sentence("answers", "courtyard", t("The band sets up in the courtyard.")),
  sentence("answers", "batteries", t("{what} for the shopping list.", { what: t("Batteries") })),
  sentence("answers", "done", t("Done.")),
  sentence("answers", "sayundo", t("Say “undo” to take it back.")),
  sentence("answers", "undone", t("Undone.")),
];

/** The sentences of a text that the assistant reads, in their order. One without a recording is an error. */
export function sentencesOf(text) {
  const found = [];
  for (let rest = text.trim(); rest; ) {
    const next = ANSWERS.find((one) => rest.startsWith(one.text));
    if (!next) throw new Error(`No recording of: ${rest}`);
    found.push(next);
    rest = rest.slice(next.text.length).trim();
  }
  return found;
}

export const recording = ({ file }) => readFileSync(new URL(`../${file}`, import.meta.url));
/** How long a recording lasts, in seconds: the last page of an Ogg file counts the samples, 48,000 a second, and those before the first. */
export function secondsOf(one) {
  const data = recording(one);
  const before = data.readUInt16LE(data.indexOf("OpusHead") + 10);
  return (Number(data.readBigInt64LE(data.lastIndexOf("OggS") + 6)) - before) / 48_000;
}
