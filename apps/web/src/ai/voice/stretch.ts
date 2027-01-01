/**
 * Speech, faster or slower, in the pitch it has. Played at another rate, a sound gets higher or lower as well; a speech service may
 * have a speed of its own, but some refuse it and others take no notice. So the sound is cut into short pieces that overlap, and these
 * are laid closer together or further apart: each is taken from where it best goes on with the one before, so that no wave is broken.
 */

/** How long a piece is, and how far from its place it may be looked for (seconds). The lowest voices take 12 ms for one wave. */
const PIECE = 0.03;
const SEARCH = 0.01;
/** The rate at which two pieces are compared at first (Hz): enough to tell how speech goes on. */
const ROUGH = 6000;

/**
 * Stretches a sound that may still be coming. What it gives is called with all samples that are there by now, channel by channel and from
 * the first one on, and returns those that can be played since it was called last. `last`: no more come.
 */
export function createStretch(rate: number, speed: number): (channels: Float32Array[], last: boolean) => Float32Array[] {
  const half = Math.max(1, Math.round((rate * PIECE) / 2));
  const size = half * 2;
  const search = Math.round(rate * SEARCH);
  const step = Math.max(1, Math.floor(rate / ROUGH));
  // Two of these, half a piece apart, add up to 1.
  const window = Float32Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / size));
  /** How many samples were given, and how many halves of a piece that is. */
  let given = 0;
  let n = 0;
  /** Where the piece before was taken from, and its second half, which the next one is laid over. */
  let before = 0;
  let over: Float32Array[] = [];

  return (channels, last) => {
    const there = channels[0]?.length ?? 0;
    if (!there) return channels;
    if (speed === 1) {
      const from = given;
      given = there;
      return from ? channels.map((samples) => samples.subarray(from)) : channels;
    }
    // With silence after the end, where the last pieces reach over it.
    const sound = last
      ? channels.map((samples) => {
          const longer = new Float32Array(there + 2 * (size + search));
          longer.set(samples);
          return longer;
        })
      : channels;
    const first = sound[0]!;
    const end = first.length - size;
    const length = Math.round(there / speed);

    /** How well the piece at `at` goes on where the one before would have: 1 is the same wave. */
    const likeness = (at: number, wanted: number, by: number) => {
      let both = 0;
      let own = 1e-9;
      for (let i = 0; i < size; i += by) {
        const sample = first[at + i]!;
        both += sample * first[wanted + i]!;
        own += sample * sample;
      }
      return both / Math.sqrt(own);
    };
    const best = (from: number, to: number, by: number, wanted: number) => {
      let found = from;
      let most = -Infinity;
      for (let at = from; at <= to; at += by) {
        const how = likeness(at, wanted, step);
        if (how > most) [most, found] = [how, at];
      }
      return found;
    };

    const made: Float32Array[][] = [];
    for (; n * half < length; n++) {
      const right = Math.round(n * half * speed);
      // Not enough is there yet to look for the next piece.
      if (!last && right + 2 * search + half + 2 * size > there) break;
      const place = Math.min(right, end - search);
      let at = place;
      if (n) {
        const wanted = Math.min(before + half, end);
        const least = Math.max(0, place - search);
        const rough = best(least, place + search, step, wanted);
        at = best(Math.max(least, rough - step), Math.min(rough + step, end), 1, wanted);
      }
      made.push(
        sound.map((samples, c) => {
          const out = new Float32Array(half);
          // The first half of the first piece has none before it to be laid over.
          for (let i = 0; i < half; i++) out[i] = samples[at + i]! * (n ? window[i]! : 1) + (over[c]?.[i] ?? 0);
          return out;
        }),
      );
      over = sound.map((samples) => Float32Array.from({ length: half }, (_, i) => samples[at + half + i]! * window[half + i]!));
      before = at;
    }
    const more = last ? length - given : made.length * half;
    given += more;
    return channels.map((_, c) => {
      const out = new Float32Array(made.length * half);
      made.forEach((halves, i) => out.set(halves[c]!, i * half));
      return out.subarray(0, more);
    });
  };
}

/** The samples of a sound, channel by channel, as long as they are at this speed. */
export const stretched = (channels: Float32Array[], rate: number, speed: number): Float32Array[] => createStretch(rate, speed)(channels, true);
