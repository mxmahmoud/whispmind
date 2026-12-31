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

/** The samples of a sound, channel by channel, as long as they are at this speed. */
export function stretched(channels: Float32Array[], rate: number, speed: number): Float32Array[] {
  if (!channels[0]?.length || speed === 1) return channels;
  const half = Math.max(1, Math.round((rate * PIECE) / 2));
  const size = half * 2;
  const search = Math.round(rate * SEARCH);
  const step = Math.max(1, Math.floor(rate / ROUGH));
  const length = Math.round(channels[0].length / speed);
  // With silence after the end, where the last pieces reach over it.
  const sound = channels.map((samples) => {
    const longer = new Float32Array(samples.length + 2 * (size + search));
    longer.set(samples);
    return longer;
  });
  const first = sound[0]!;
  const last = first.length - size;
  const out = channels.map(() => new Float32Array(length + size));
  // Two of these, half a piece apart, add up to 1.
  const window = Float32Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / size));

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

  let before = 0;
  for (let n = 0; n * half < length; n++) {
    const place = Math.min(Math.round(n * half * speed), last - search);
    let at = place;
    if (n) {
      const wanted = Math.min(before + half, last);
      const least = Math.max(0, place - search);
      const rough = best(least, place + search, step, wanted);
      at = best(Math.max(least, rough - step), Math.min(rough + step, last), 1, wanted);
    }
    sound.forEach((samples, c) => {
      const to = out[c]!;
      // The first half of the first piece has none before it to be laid over.
      for (let i = 0; i < size; i++) to[n * half + i]! += samples[at + i]! * (n || i >= half ? window[i]! : 1);
    });
    before = at;
  }
  return out.map((samples) => samples.subarray(0, length));
}

/** A sound as it is played at this speed, from this moment of it on (seconds). */
export function atSpeed(context: AudioContext, sound: AudioBuffer, speed: number, from = 0): AudioBuffer {
  if (speed === 1 && !from) return sound;
  const rate = sound.sampleRate;
  const channels = Array.from({ length: sound.numberOfChannels }, (_, i) => sound.getChannelData(i).subarray(Math.floor(from * rate)));
  if (!channels[0]?.length) return context.createBuffer(1, 1, rate);
  const played = stretched(channels, rate, speed);
  const buffer = context.createBuffer(played.length, played[0]!.length, rate);
  played.forEach((samples, i) => buffer.getChannelData(i).set(samples));
  return buffer;
}
