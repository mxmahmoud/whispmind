/**
 * Several models for one use of the voice, as they stand in the settings: names separated by commas, the first being the usual one,
 * and in another setting a voice for each of them, in the same order (`row` and `speaking` in the assistant's voice.js read them the same way).
 */

/** The most models of one use. */
export const MOST_MODELS = 5;
/** Written in place of a voice: this model is sent none. */
export const NO_VOICE = "-";

export interface ModelEntry {
  model: string;
  /** The voice it is given, NO_VOICE for none; "" where the setting says nothing of it. */
  voice: string;
}

const placesOf = (setting: string) => setting.split(/\r\n|[,;،؛\r\n]/).map((one) => one.trim());

/** The models of a setting in the order they are asked, each with its voice: a single voice counts for all of them. */
export function rowOf(models: string, voices = ""): ModelEntry[] {
  const all = placesOf(voices);
  return placesOf(models)
    .map((model, i) => ({ model, voice: (all.length === 1 ? all[0] : all[i]) ?? "" }))
    .filter(({ model }, i, row) => model && row.findIndex((other) => other.model === model) === i);
}

export const modelsOf = (row: ModelEntry[]) => row.map(({ model }) => model).join(", ");

/** The voices as they are typed: nothing where none was chosen for any of them. */
export const voicesOf = (row: ModelEntry[]) => (row.length < 2 ? (row[0]?.voice ?? "") : row.some(({ voice }) => voice) ? row.map(({ voice }) => voice || NO_VOICE).join(", ") : "");

/** One more at the end. The voices chosen so far are those of the others: it has none. */
export const withModel = (row: ModelEntry[], model: string): ModelEntry[] => [...row, { model, voice: row.some(({ voice }) => voice) ? NO_VOICE : "" }];

/** Why a model failed lately, as the server says it to administrators (GET /info, `voice.rows`). */
export interface Failure {
  /** Milliseconds since 1970, as `until`: the time from which it is asked again. */
  at: number;
  why: string;
  /** The status of the service's answer. */
  status?: number;
  until?: number;
  /** It has answered since. */
  over?: boolean;
}

export interface ModelState {
  model: string;
  voice?: string;
  failed?: Failure;
}
